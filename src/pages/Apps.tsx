import type { PageDef } from "../types";

/** Placeholder: installed apps and their leftover files. Replaced by the Apps page. */
function AppsBody() {
  return <section className="apps-page"><h1>Apps</h1></section>;
}

export function LiveApps() {
  return <AppsBody />;
}

export const appsPage: PageDef = {
  title: "Apps",
  sub: "Installed apps and the files they leave behind.",
  ownHeading: true,
  spec: { purpose: "See installed apps, their size and leftover files.", avail: [], flow: null, cmds: [], states: [] },
  Body: AppsBody,
};
