import type { PageDef } from "../types";

/** Placeholder: Clean's detailed review of what was found. Replaced by the Clean page. */
export function LiveCleanReview() {
  return <section className="review-page"><h1>Review</h1></section>;
}

export const reviewPage: PageDef = {
  title: "Review",
  sub: "Everything the scan found, grouped by why it can go.",
  ownHeading: true,
  spec: { purpose: "Review and choose what to clean.", avail: [], flow: null, cmds: [], states: [] },
  Body: LiveCleanReview,
};
