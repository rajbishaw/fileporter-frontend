import { useSyncExternalStore } from "react";
import { SAMPLE_STARTUP } from "../../data/apps";

/**
 * Prototype-only state for the Apps page. Kept outside the component so removals, selection and
 * an Undo from a toast survive leaving the page and coming back.
 */

export type AppsView = "uninstall" | "startup";
export type AppsSort = "size" | "name" | "used" | "installed";

export interface AppsState {
  view: AppsView;
  q: string;
  sort: AppsSort;
  /** 1 is the natural order of the sort (biggest, A to Z, longest ago, newest); -1 reverses it. */
  dir: 1 | -1;
  /** Selected app ids, in the order they were picked. */
  sel: string[];
  /** Ticked file keys. */
  chk: Record<string, boolean>;
  /** Expanded app ids. */
  open: Record<string, boolean>;
  /** Apps moved to the Trash (hidden until undone). */
  gone: Record<string, boolean>;
  startup: Record<string, boolean>;
}

let state: AppsState = {
  view: "uninstall",
  q: "",
  sort: "size",
  dir: 1,
  sel: [],
  chk: {},
  open: {},
  gone: {},
  startup: Object.fromEntries(SAMPLE_STARTUP.map((s) => [s.id, s.on])),
};

const listeners = new Set<() => void>();

export function setAppsState(recipe: (prev: AppsState) => AppsState) {
  state = recipe(state);
  listeners.forEach((l) => l());
}

export function getAppsState() {
  return state;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAppsState() {
  return useSyncExternalStore(subscribe, getAppsState, getAppsState);
}
