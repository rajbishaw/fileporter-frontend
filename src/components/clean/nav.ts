import type { CleanCategoryId } from "./model";

/** Category the review should open on (a breakdown link on the landing); taken once by the review. */
let requested: CleanCategoryId | null = null;
export const requestCategory = (id: CleanCategoryId | null) => { requested = id; };
export function takeRequestedCategory(): CleanCategoryId | null {
  const id = requested;
  requested = null;
  return id;
}
