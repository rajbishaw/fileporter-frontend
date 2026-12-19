import { CleanLanding } from "../components/clean/Landing";
import type { PageDef } from "../types";

/** Clean (browser prototype): the same landing on sample data. */
function Overview() {
  return <CleanLanding />;
}

export const overviewPage: PageDef = {
  title: "Clean",
  sub: "What FilePorter found that you could free up.",
  ownHeading: true,
  spec: {
    purpose: "First screen. Shows how much space the latest scan found, with one way forward: Review results.",
    avail: [
      "Total found, item and category counts, Scan again",
      "Review results plays the loading animation, then opens Ready to clean",
      "Breakdown links (large files, duplicates, unnecessary files) open that category",
      "Disk space and when the computer was last scanned",
      "First run: choose what to scan. Scanning: live progress. Error: cause and Try again",
    ],
    flow: ["Scan", "Clean", "Review results", "Ready to clean"],
    cmds: ["suggestions_list", "regenerable_folders_list", "folders_list", "files_scan", "duplicates_find", "storage_volumes"],
    states: ["Never scanned", "Scanning", "Results", "Nothing found", "Error"],
  },
  Body: Overview,
};
